import {
  checkedHyperlinkLabel as validateHyperlinkLabel,
  checkedHyperlinkUrl as validateHyperlinkUrl,
} from '../../../../js/hwpx-hyperlink-url.mjs';
import type { EditorState } from '../state/editor-state.ts';
import { getSelectionClipboard } from '../state/clipboard-state.ts';
import { takesLink } from './text-owner.ts';

export type HyperlinkOperation = 'insert' | 'retarget';
export interface HwpxHyperlinkTarget {
  readonly section: number;
  readonly paragraph: number;
  readonly beginNode: number;
  readonly endNode: number;
  readonly beginId: number;
  readonly url: string;
}
export interface Hwp5HyperlinkTarget {
  readonly section: number;
  readonly paragraph: number;
  readonly controlNode: number;
  readonly url: string;
}
export type HyperlinkTarget = HwpxHyperlinkTarget | Hwp5HyperlinkTarget;
export type HyperlinkOption =
  | { readonly operation: 'insert' }
  | { readonly operation: 'retarget'; readonly target: HyperlinkTarget };

export const checkedHyperlinkUrl: (value: string) => string = validateHyperlinkUrl;
export const checkedHyperlinkLabel: (value: string) => string = validateHyperlinkLabel;

/**
 * Admission must be supplied by the format-specific runtime. Recheck after any awaited read.
 * A link goes around selected text, or at a caret brings its own.
 */
export function captureHyperlinkSelection(state: EditorState, place: 'text' | 'caret' = 'text') {
  const content = state.content as
    | {
        format?: string;
        readOnly?: boolean;
        limited?: boolean;
        window?: unknown;
        hwpxHyperlinkDiscoveryAvailable?: boolean;
        hwp5HyperlinkDiscoveryAvailable?: boolean;
      }
    | undefined;
  const capabilities = state.capabilities as { readOnly?: boolean } | undefined;
  const revision = state.nativeHistoryRevision;
  if (
    state.status !== 'ready' ||
    !state.documentId ||
    state.historyRecoveryRequired ||
    content?.readOnly ||
    content?.limited ||
    content?.window ||
    capabilities?.readOnly ||
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    revision === undefined ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    throw Error('HyperlinkRequiresEditableDocument');

  const { target, text, editReason } = getSelectionClipboard(state);
  const fits = place === 'caret' ? target?.startUnit === target?.endUnit : Boolean(text);
  if (!target || text === null || !fits || !takesLink(target))
    throw Error(place === 'caret' ? 'HyperlinkRequiresCaret' : 'HyperlinkRequiresSelection');
  return {
    content,
    text,
    editReason,
    basis: { revision, selectionVersion: state.stateVersion, selection: target },
  };
}

export function captureHyperlinkOption(state: EditorState, option: HyperlinkOption) {
  const { content, text, editReason, basis } = captureHyperlinkSelection(state);
  const target = basis.selection;

  if (option.operation === 'insert') {
    if ((content?.format !== 'hwpx' && content?.format !== 'hwp5') || editReason)
      throw Error('UnsupportedHyperlinkInsertionSelection');
    return Object.freeze({ ...basis, operation: 'insert' as const, expectedText: text });
  }
  if (option.operation !== 'retarget') throw Error('UnsupportedHyperlinkOperation');
  if ('controlNode' in option.target) {
    const { section, paragraph, controlNode, url } = option.target;
    if (
      content?.format !== 'hwp5' ||
      section !== target.section ||
      paragraph !== target.paragraph ||
      !Number.isSafeInteger(controlNode) ||
      controlNode < 0 ||
      controlNode > 0xffffffff
    )
      throw Error('UnsupportedHyperlinkTarget');
    return Object.freeze({
      ...basis,
      operation: 'retarget' as const,
      target: Object.freeze({ section, paragraph, controlNode, url: checkedHyperlinkUrl(url) }),
    });
  }
  const { section, paragraph, beginNode, endNode, beginId, url } = option.target;
  if (
    content?.format !== 'hwpx' ||
    section !== target.section ||
    paragraph !== target.paragraph ||
    ![section, paragraph, beginNode, endNode, beginId].every(
      (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff,
    ) ||
    beginNode >= endNode
  )
    throw Error('UnsupportedHyperlinkTarget');
  return Object.freeze({
    ...basis,
    operation: 'retarget' as const,
    target: Object.freeze({
      section,
      paragraph,
      beginNode,
      endNode,
      beginId,
      url: checkedHyperlinkUrl(url),
    }),
  });
}

export type HyperlinkCapture = ReturnType<typeof captureHyperlinkOption>;

declare const hyperlinkEditTarget: unique symbol;
export type HyperlinkEditTarget = { readonly [hyperlinkEditTarget]: true };

export function hyperlinkSelector(capture: HyperlinkCapture) {
  if (capture.operation === 'insert') {
    const { section, paragraph, startUnit, endUnit } = capture.selection;
    return {
      operation: 'insert',
      section,
      paragraph: paragraph + 1,
      range: { start: startUnit, end: endUnit },
      target: null,
    };
  }
  if ('controlNode' in capture.target) throw Error('UnsupportedHyperlinkTarget');
  const { section, paragraph, beginNode, endNode, beginId } = capture.target;
  return {
    operation: 'retarget',
    section,
    paragraph: paragraph + 1,
    range: null,
    target: { beginElement: beginNode, endElement: endNode, beginId },
  };
}
