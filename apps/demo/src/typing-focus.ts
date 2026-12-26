// Everything here takes the focus for itself, or shows something to choose or to copy.
const controls = [
  'input',
  'textarea',
  'select',
  'button',
  'a[href]',
  'label',
  'summary',
  'dialog',
  'canvas',
  '[tabindex]',
  '[contenteditable]',
  '[data-role="surface-mount"]',
].join();

/**
 * Keeps the caret in the document while the pointer presses the empty parts of the screen around it:
 * the gaps of the toolbar, the ruler, the status bar. A key that finds no focus at all goes to the
 * document, so that a letter is never lost.
 */
export function keepTypingFocus(
  root: HTMLElement,
  options: { ready(): boolean; focus(): unknown; signal: AbortSignal },
) {
  const doc = root.ownerDocument;
  root.addEventListener(
    'mousedown',
    (event) => {
      if (event.defaultPrevented || !options.ready()) return;
      if (!(event.target as Element).closest(controls)) event.preventDefault();
    },
    { signal: options.signal },
  );
  doc.addEventListener(
    'keydown',
    (event) => {
      const unfocused = !doc.activeElement || doc.activeElement === doc.body;
      // Composition starts with a key that has no letter of its own yet.
      const writes = event.key.length === 1 || event.keyCode === 229;
      if (
        event.defaultPrevented ||
        !unfocused ||
        !writes ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        doc.querySelector('dialog:modal') ||
        !options.ready()
      )
        return;
      // The letter of this key goes to whatever has the focus when the key has been handled.
      options.focus();
    },
    { signal: options.signal, capture: true },
  );
}
