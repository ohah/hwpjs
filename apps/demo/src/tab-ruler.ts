import type { DemoPageStatusHost } from './page-status.ts';
import { UNITS } from './paragraph-ruler-model.ts';
import {
  nextKind,
  tabNames,
  tabPosition,
  withTab,
  withoutTab,
  type RulerTab,
  type RulerTabs,
} from './tab-ruler-model.ts';
import './tab-ruler.css';

/** 끌어낸 탭은 눈금자에서 이만큼 떨어지면 없어진다. */
const AWAY = 18;

/** 눈금자를 누르면 탭이 생기고, 탭은 끌어서 옮기며 눈금자 밖으로 끌어내면 없어진다. */
export function mountTabRuler(options: {
  readonly ruler: HTMLElement;
  readonly surface: HTMLElement;
  getHost(): DemoPageStatusHost | undefined;
  apply(stops: readonly RulerTab[], tabs: RulerTabs): Promise<boolean>;
  onStatus(text: string): void;
}) {
  const { ruler, surface } = options,
    doc = ruler.ownerDocument,
    realm = doc.defaultView!,
    events = new AbortController(),
    signal = { signal: events.signal };
  const clip = ruler.querySelector<HTMLElement>('.hwp-demo-ruler-clip');
  const layer = doc.createElement('div'),
    guide = doc.createElement('div');
  layer.className = 'hwp-demo-ruler-tabs';
  guide.className = 'hwp-demo-ruler-guide';
  guide.hidden = true;
  clip?.append(layer);
  ruler.append(guide);
  let shown: { left: number; width: number; tabs: RulerTabs; scale: number } | null = null,
    drag: { id: number; tab: RulerTab; mark: HTMLElement; x: number; to: RulerTab | null } | null =
      null,
    press: { id: number; x: number; y: number } | null = null,
    pending: number | undefined,
    busy = false,
    painted = '';

  const put = (mark: HTMLElement, position: number) => {
    mark.style.left = `${(shown!.left + position / UNITS) * shown!.scale}px`;
  };
  function mark(tab: RulerTab) {
    const element = doc.createElement('span');
    element.dataset.align = tab.align;
    element.title =
      `${tabNames[tab.align]} ${((tab.position / 7200) * 25.4).toFixed(1)}mm. ` +
      '끌어서 옮기고, 눈금자 밖으로 끌어내면 없어집니다. 두 번 누르면 종류가 바뀝니다.';
    put(element, tab.position);
    element.addEventListener(
      'pointerdown',
      (event) => {
        // 문서에 있는 커서와 선택을 그대로 둔다.
        event.preventDefault();
        event.stopPropagation();
        if (event.button || drag || busy) return;
        element.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, tab, mark: element, x: event.clientX, to: tab };
      },
      signal,
    );
    element.addEventListener('pointermove', move, signal);
    element.addEventListener('pointerup', drop, signal);
    for (const type of ['pointercancel', 'lostpointercapture'])
      element.addEventListener(type, () => drag?.mark === element && end(), signal);
    element.addEventListener(
      'dblclick',
      () => {
        const next = { ...tab, align: nextKind(tab.align) };
        if (shown) void change(withTab(shown.tabs.stops, next, tab), `${tabNames[next.align]}`);
      },
      signal,
    );
    return element;
  }
  function move(event: PointerEvent) {
    if (drag?.id !== event.pointerId || !shown) return;
    const box = ruler.getBoundingClientRect(),
      pixels = drag.tab.position / UNITS + (event.clientX - drag.x) / shown.scale;
    const away = event.clientY < box.top - AWAY || event.clientY > box.bottom + AWAY;
    const position =
      event.clientX === drag.x ? drag.tab.position : tabPosition(pixels, shown.width);
    drag.to = away || position === null ? null : { ...drag.tab, position };
    drag.mark.classList.toggle('is-leaving', !drag.to);
    guide.hidden = !drag.to;
    if (!drag.to) return;
    put(drag.mark, drag.to.position);
    const at = drag.mark.getBoundingClientRect(),
      page = surface.getBoundingClientRect();
    guide.style.left = `${at.left + at.width / 2}px`;
    guide.style.top = `${page.top}px`;
    guide.style.height = `${page.height}px`;
  }
  function drop(event: PointerEvent) {
    if (drag?.id !== event.pointerId || !shown) return;
    const { tab, to } = drag,
      { stops } = shown.tabs;
    end();
    if (!to) void change(withoutTab(stops, tab), '없앴습니다');
    else if (to.position !== tab.position) void change(withTab(stops, to, tab), '옮겼습니다');
  }
  function end() {
    drag = null;
    guide.hidden = true;
    painted = '';
    refresh();
  }
  async function change(stops: readonly RulerTab[], what: string) {
    if (busy || !shown) return;
    busy = true;
    try {
      const done = await options.apply(stops, shown.tabs);
      options.onStatus(
        !done
          ? '이 문단의 탭은 눈금자로 바꿀 수 없습니다.'
          : what.endsWith('탭')
            ? `${what}으로 바꿨습니다.`
            : `탭을 ${what}.`,
      );
    } catch {
      options.onStatus('이 문단의 탭은 눈금자로 바꿀 수 없습니다.');
    } finally {
      busy = false;
      refresh();
    }
  }
  function update() {
    pending = undefined;
    if (drag || events.signal.aborted) return;
    const host = options.getHost(),
      page = host?.getPageGeometry?.(),
      value = page && host?.getParagraphRuler?.();
    shown = value?.tabs
      ? { left: value.left, width: value.width, tabs: value.tabs, scale: page!.scale }
      : null;
    layer.hidden = !shown;
    clip?.classList.toggle('takes-tabs', shown !== null);
    if (!shown) return;
    layer.style.left = `${page!.paperLeft - page!.viewportLeft}px`;
    const now = JSON.stringify(shown);
    if (now === painted) return;
    painted = now;
    layer.replaceChildren(...shown.tabs.stops.map(mark));
  }
  const refresh = () => {
    pending ??= realm.requestAnimationFrame(update);
  };
  // 눈금자의 빈 곳. 여백 표시는 자기 자리의 누름을 따로 받는다.
  const free = (event: PointerEvent) =>
    !(event.target as Element).closest(
      '.hwp-demo-ruler-margins > span,.hwp-demo-ruler-tabs > span',
    );
  clip?.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button || !shown || !free(event)) return;
      event.preventDefault();
      press = { id: event.pointerId, x: event.clientX, y: event.clientY };
    },
    signal,
  );
  clip?.addEventListener(
    'pointerup',
    (event) => {
      const own = press;
      press = null;
      if (own?.id !== event.pointerId || !shown || busy) return;
      if (Math.hypot(event.clientX - own.x, event.clientY - own.y) > 3) return;
      const pixels =
        (event.clientX - layer.getBoundingClientRect().left) / shown.scale - shown.left;
      const position = tabPosition(pixels, shown.width);
      if (position === null) return;
      const tab = { position, align: 'left', leader: 'none' } as const;
      void change(withTab(shown.tabs.stops, tab), '넣었습니다');
    },
    signal,
  );
  realm.addEventListener(
    'keydown',
    (event) => {
      if (!drag || event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      end();
    },
    { capture: true, signal: events.signal },
  );
  surface.addEventListener('scroll', refresh, { capture: true, signal: events.signal });
  realm.addEventListener('resize', refresh, signal);
  const unsubscribe = options.getHost()?.subscribePageStatus?.(refresh);
  refresh();
  return {
    refresh,
    dispose() {
      events.abort();
      if (pending !== undefined) realm.cancelAnimationFrame(pending);
      unsubscribe?.();
      layer.remove();
      guide.remove();
    },
  };
}
