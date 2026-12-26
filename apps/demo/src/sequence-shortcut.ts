import type { DemoCommand } from './shell-contract.ts';
import { inputMethodKey, takeInputMethodKey } from './input-method-key.ts';

/** 웹한글처럼 앞 키를 누른 다음 뒤 키로 고르는 명령이다. 뒤 키에서는 Ctrl을 떼지 않아도 된다. */
const sequences: Readonly<Record<string, Readonly<Record<string, DemoCommand>>>> = {
  KeyG: { KeyC: 'toggle-marks', KeyT: 'toggle-paragraph-marks', KeyQ: 'zoom-reset' },
  KeyK: {
    KeyH: 'insert-link',
    KeyE: 'insert-click-field',
    KeyR: 'cross-reference',
    KeyB: 'insert-bookmark',
    KeyN: 'paragraph-number-shape',
    KeyO: 'outline-shape',
  },
  KeyQ: { KeyF: 'find', KeyA: 'replace' },
  KeyM: {
    KeyK: 'text-color-black',
    KeyR: 'text-color-red',
    KeyB: 'text-color-blue',
    KeyD: 'text-color-purple',
    KeyG: 'text-color-green',
    KeyY: 'text-color-yellow',
    KeyC: 'text-color-cyan',
    KeyW: 'text-color-white',
  },
  KeyN: {
    KeyC: 'insert-caption',
    KeyL: 'insert-band',
    KeyN: 'insert-footnote',
    KeyE: 'insert-endnote',
    KeyI: 'insert-image',
    KeyP: 'insert-page-number',
    KeyS: 'hide-page-parts',
    KeyT: 'insert-table',
    KeyA: 'table-divide',
    KeyZ: 'table-join',
    KeyM: 'insert-equation',
    KeyH: 'insert-header',
    KeyG: 'section-settings',
  },
};
// Ctrl+N은 Windows 브라우저가 새 창에 쓴다. 웹한글도 Alt+N을 함께 받는다.
const altPrefixes: ReadonlySet<string> = new Set(['KeyN', 'KeyK']);

/** 문서 입력 이외의 폼은 건드리지 않습니다. */
export function mountSequenceShortcuts(options: {
  root: HTMLElement;
  available: (command: DemoCommand) => boolean;
  execute: (command: DemoCommand) => void | Promise<void>;
  claimed: (event: KeyboardEvent) => boolean;
  onError: (error: unknown) => void;
  onUnavailable?: (command: DemoCommand) => void;
  /** Option과 글자 키는 macOS에서 글자를 만들므로 앞 키로 쓰지 않는다. */
  altPrefix?: boolean;
  now?: () => number;
}) {
  let armed: { readonly prefix: string; readonly alt: boolean; readonly until: number } | null =
      null,
    closed = false;
  const now = options.now ?? Date.now;
  const reset = () => {
    armed = null;
  };
  const keydown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement | null;
    const documentTarget = target?.matches?.(
      '[data-hwpjs-document-input], [data-hwpjs-surface] canvas',
    );
    const previous = armed;
    reset();
    if (
      closed ||
      event.defaultPrevented ||
      // 뒤 키는 한글 입력 상태에서도 명령이다. 앞 키는 조합이 끝난 다음에 받는다.
      (inputMethodKey(event) && !previous) ||
      event.repeat ||
      event.metaKey ||
      event.shiftKey ||
      event.getModifierState?.('AltGraph') ||
      !documentTarget
    )
      return;
    const time = now();
    const command =
      previous && previous.until > time && (!event.altKey || previous.alt)
        ? sequences[previous.prefix]?.[event.code]
        : undefined;
    if (command) {
      event.preventDefault();
      event.stopImmediatePropagation();
      // A recognized sequence must never turn its terminal key into a text edit.
      const run = () => {
        if (closed) return;
        try {
          if (!options.available(command)) {
            options.onUnavailable?.(command);
            return;
          }
          Promise.resolve(options.execute(command)).catch(options.onError);
        } catch (error) {
          options.onError(error);
        }
      };
      if (inputMethodKey(event)) takeInputMethodKey(event, run);
      else run();
      return;
    }
    if (inputMethodKey(event)) return;
    const alt =
      event.altKey && !event.ctrlKey && options.altPrefix === true && altPrefixes.has(event.code);
    if (!Object.hasOwn(sequences, event.code) || (!alt && (event.altKey || !event.ctrlKey))) return;
    if (options.claimed(event) || !Object.values(sequences[event.code]!).some(options.available))
      return;
    armed = { prefix: event.code, alt, until: time + 1500 };
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  options.root.addEventListener('keydown', keydown, true);
  options.root.addEventListener('focusout', reset);
  options.root.addEventListener('compositionstart', reset);
  return {
    dispose() {
      if (closed) return;
      closed = true;
      reset();
      options.root.removeEventListener('keydown', keydown, true);
      options.root.removeEventListener('focusout', reset);
      options.root.removeEventListener('compositionstart', reset);
    },
  };
}
