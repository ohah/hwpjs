const composition = [
  'compositionstart',
  'compositionupdate',
  'compositionend',
  'beforeinput',
  'input',
  'textInput',
];
/** 입력기가 받았는지와 상관없이 문서 입력칸에서 누른 글자 키다. */
export const inputMethodKey = (event: KeyboardEvent) =>
  event.keyCode === 229 || event.isComposing === true;

/**
 * 한글 입력기가 받은 글자 키를 명령으로 쓴다. 입력기의 글자는 막을 수 없으므로, 뒤따르는 조합을
 * 버리고 입력칸을 되돌린 다음 명령을 실행한다. 먼저 실행하면 명령이 연 창에 글자가 들어간다.
 */
export function takeInputMethodKey(event: KeyboardEvent, run: () => void) {
  const input = event.target as HTMLTextAreaElement,
    view = input.ownerDocument.defaultView!;
  const { value, selectionStart, selectionEnd } = input;
  const events = new AbortController();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    run();
  };
  for (const type of composition)
    view.addEventListener(
      type,
      (own) => {
        if (own.target !== input) return;
        own.stopImmediatePropagation();
        if (own.cancelable) own.preventDefault();
        if (type !== 'input') return;
        // 값을 다시 쓰면 브라우저가 조합을 끝낸다.
        input.value = value;
        input.setSelectionRange?.(selectionStart, selectionEnd);
        view.setTimeout(finish);
      },
      { capture: true, signal: events.signal },
    );
  // 다음 키부터는 보통 입력이다.
  view.addEventListener(
    'keydown',
    () => {
      events.abort();
      finish();
    },
    { capture: true, signal: events.signal },
  );
  view.setTimeout(finish, 80);
}
