import { retainedAutomaticNumberPlainText } from './automatic-number-content.mjs';

/**
 * The text of an HWPX note begins with a place for its number, which the screen leaves out. A search
 * counts in the stored text, and the caret and the selection in the text of the screen.
 */
function hiddenPlaces(editor, section, paragraph, stored) {
  if (!stored?.startsWith('\ufffc')) return 0;
  const shown = retainedAutomaticNumberPlainText(editor, section, paragraph, null, stored);
  return stored.length - shown.length;
}

/** A caret of the screen, as a search asks for it. */
export function storedCaretRequest(editor, request) {
  const { target } = request;
  if (target?.kind !== 'paragraph') return request;
  const { section, paragraph, beforeText, unit } = target;
  const stored = editor.anchorText?.(section, paragraph);
  return stored === '\ufffc' + beforeText && hiddenPlaces(editor, section, paragraph, stored) === 1
    ? { ...request, target: { ...target, beforeText: stored, unit: unit + 1 } }
    : request;
}

/** A match of a search, as the screen selects it. */
export function shownTextSelection(editor, found) {
  const { target, beforeText } = found;
  if (target?.kind !== 'paragraph') return found;
  const hidden = hiddenPlaces(editor, target.section, target.paragraph, beforeText);
  if (!hidden || target.startUnit < hidden) return found;
  return {
    ...found,
    beforeText: beforeText.slice(hidden),
    target: {
      ...target,
      startUnit: target.startUnit - hidden,
      endUnit: target.endUnit - hidden,
    },
  };
}
