import {
  compileKeymap,
  resolveKeyboardShortcut,
  type KeymapConfig,
  type KeymapPlatform,
} from '@hwpjs/core';
export interface KeyboardShortcutsOptions {
  readonly root: HTMLElement;
  readonly config: KeymapConfig;
  readonly platform: KeymapPlatform;
  /** Suppress old built-in handlers when a consumer disables/reassigns a default binding. */
  readonly fallback?: KeymapConfig;
  /** Host focus/modal boundary, evaluated before claiming any key. */
  readonly shouldHandle?: (event: KeyboardEvent) => boolean;
  readonly isAvailable: (command: string) => boolean;
  readonly execute: (command: string) => void | Promise<void>;
  /** Focus a ready document input for the browser's trusted primary+V action. */
  readonly nativePaste?: () => boolean;
  /**
   * Ends the active composition with the text it shows. The last Hangul syllable is still being
   * composed when a shortcut follows it, so without this the shortcut would be lost.
   */
  readonly commitComposition?: () => boolean;
  readonly onUnavailable?: (command: string) => void;
  readonly onError?: (error: unknown) => void;
}
/** Host keyboard boundary; pure matching/configuration stays in core. */
export function createKeyboardShortcuts(options: KeyboardShortcutsOptions) {
  let compiled = compileKeymap(options.config, options.platform),
    closed = false;
  const fallback = options.fallback ? compileKeymap(options.fallback, options.platform) : undefined;
  const keyboard = (event: KeyboardEvent) => {
    if (closed || event.defaultPrevented || options.shouldHandle?.(event) === false) return;
    const target = event.target as Element | null;
    if (
      target &&
      typeof target.closest === 'function' &&
      target.closest('input,textarea,select,[contenteditable]') &&
      !target.closest('[data-hwpjs-document-input]')
    )
      return;
    let input = {
      code: event.code,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      altKey: event.altKey,
      shiftKey: event.shiftKey,
      isComposing: event.isComposing,
      keyCode: event.keyCode,
      repeat: event.repeat,
      altGraph: event.getModifierState?.('AltGraph') === true,
    };
    // Key code 229 is the input method's own key; it keeps those.
    if (
      input.isComposing &&
      input.keyCode !== 229 &&
      (input.ctrlKey || input.metaKey || input.altKey || /^F\d+$/.test(input.code))
    ) {
      const pressed = { ...input, isComposing: false };
      if (resolveKeyboardShortcut(compiled, pressed) && options.commitComposition?.() === true)
        input = pressed;
    }
    const binding = resolveKeyboardShortcut(compiled, input);
    if (!binding) {
      // 반복을 허용하지 않는 명령과 해제된 기본 키는 기존 핸들러로 새지 않는다.
      const initialInput = { ...input, repeat: false };
      const original =
        (event.repeat && resolveKeyboardShortcut(compiled, initialInput)) ||
        (fallback && resolveKeyboardShortcut(fallback, initialInput));
      if (original) {
        event.stopPropagation();
        if (
          event.repeat ||
          [
            'copy',
            'cut',
            'paste',
            'undo',
            'redo',
            'block-selection',
            'table-cell-block',
            'table-cell-block-extend',
          ].includes(original.command)
        )
          event.preventDefault();
      }
      return;
    }
    // Capture before Canvas' built-in key handlers: one keypress means one public command.
    event.stopPropagation();
    try {
      if (!options.isAvailable(binding.command)) {
        event.preventDefault();
        options.onUnavailable?.(binding.command);
        return;
      }
      const primary =
        options.platform === 'mac'
          ? input.metaKey && !input.ctrlKey
          : input.ctrlKey && !input.metaKey;
      if (
        binding.command === 'paste' &&
        input.code === 'KeyV' &&
        primary &&
        !input.altKey &&
        !input.shiftKey &&
        options.nativePaste?.() === true
      ) {
        // Browser dispatches a trusted paste event to the now-focused input.
        // Existing Canvas input/lease handling owns the edit; do not issue a second command.
        if (!options.isAvailable(binding.command)) {
          event.preventDefault();
          options.onUnavailable?.(binding.command);
        }
        return;
      }
      event.preventDefault();
      const result = options.execute(binding.command);
      if (result && typeof result.then === 'function')
        void result.catch((error) => {
          if (!closed) options.onError?.(error);
        });
    } catch (error) {
      event.preventDefault();
      if (!closed) options.onError?.(error);
    }
  };
  options.root.addEventListener('keydown', keyboard, true);
  return {
    setConfig(config: KeymapConfig) {
      if (closed) throw Error('KeyboardShortcutsDisposed');
      const next = compileKeymap(config, options.platform);
      compiled = next;
    },
    dispose() {
      if (closed) return;
      closed = true;
      options.root.removeEventListener('keydown', keyboard, true);
    },
  };
}
