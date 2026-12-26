/** 넘치는 도구를 좌우 단추로 한 화면씩 넘긴다. 스크롤 막대는 단추 이름을 가려서 쓰지 않는다. */
export function createToolScroller(strip: HTMLElement) {
  const doc = strip.ownerDocument;
  const element = doc.createElement('div');
  element.className = 'hwp-demo-tool-strip';
  const button = (label: string, sign: string) => {
    const node = doc.createElement('button');
    node.type = 'button';
    node.className = 'hwp-demo-tool-page';
    node.textContent = sign;
    node.title = label;
    node.setAttribute('aria-label', label);
    // 키보드로 옮길 때는 초점을 받은 도구가 스스로 보이는 곳으로 온다.
    node.tabIndex = -1;
    node.hidden = true;
    return node;
  };
  const previous = button('이전 도구 보기', '‹'),
    next = button('다음 도구 보기', '›');
  element.append(previous, strip, next);
  const events = new AbortController();
  const listen = (node: EventTarget, type: string, run: (event: any) => void, passive = true) =>
    node.addEventListener(type, run, { signal: events.signal, passive });

  const update = () => {
    const overflows = strip.scrollWidth > element.clientWidth + 1;
    previous.hidden = next.hidden = !overflows;
    previous.disabled = !(strip.scrollLeft > 1);
    next.disabled = !(strip.scrollLeft < strip.scrollWidth - strip.clientWidth - 1);
  };
  /** 잘린 도구가 다음 화면의 처음에 온다. */
  const turn = (forward: boolean) => {
    const frame = strip.getBoundingClientRect();
    const tools = [...strip.querySelectorAll<HTMLElement>('button')]
      .filter((tool) => tool.getClientRects().length > 0)
      .map((tool) => tool.getBoundingClientRect());
    const first = forward
      ? tools.find((tool) => tool.right > frame.right + 1)
      : tools.find((tool) => tool.left >= frame.left - frame.width);
    const calm = strip.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (first)
      strip.scrollBy({
        left: first.left - frame.left,
        behavior: calm?.matches ? 'auto' : 'smooth',
      });
  };
  for (const [node, forward] of [
    [previous, false],
    [next, true],
  ] as const) {
    // 문서의 선택과 초점을 그대로 둔다.
    listen(node, 'pointerdown', (event) => event.preventDefault(), false);
    listen(node, 'mousedown', (event) => event.preventDefault(), false);
    listen(node, 'click', () => turn(forward));
  }
  listen(strip, 'scroll', update);
  listen(
    strip,
    'wheel',
    (event: WheelEvent) => {
      if (next.hidden || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      event.preventDefault();
      strip.scrollLeft += event.deltaY;
    },
    false,
  );
  const Observer = doc.defaultView?.ResizeObserver;
  const sizes = Observer && new Observer(update);
  sizes?.observe(element);
  return {
    element,
    update,
    destroy() {
      sizes?.disconnect();
      events.abort();
    },
  };
}
