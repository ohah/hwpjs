import type { HeadlessEditor, SaveOptions } from '@hwpjs/core';

/** Per-document user consent, separate from the document's authoritative state. */
export function mountSavePolicy(root: HTMLElement, editor: HeadlessEditor) {
  const doc = root.ownerDocument,
    label = doc.createElement('label'),
    input = doc.createElement('input');
  input.type = 'checkbox';
  input.dataset.role = 'allow-stale-layout';
  label.className = 'hwp-demo-save-policy';
  label.append(input, doc.createTextNode('줄 배치가 달라질 수 있는 HWP 저장 허용'));
  label.title = '편집 후 줄 배치가 아직 갱신되지 않은 HWP는 한글에서 다시 조판해야 합니다.';
  const protection = doc.createElement('label'),
    unprotected = doc.createElement('input');
  protection.className = 'hwp-demo-save-policy';
  unprotected.type = 'checkbox';
  unprotected.dataset.role = 'allow-unprotected-output';
  protection.append(unprotected, doc.createTextNode('암호가 해제된 사본으로 저장하는 데 동의'));
  root.append(label, protection);
  let documentId: string | null = null,
    disposed = false;
  const refresh = () => {
    const state = editor.getEditorState();
    if (state.documentId !== documentId) {
      documentId = state.documentId;
      input.checked = unprotected.checked = false;
    }
    const content = state.content as
      | { format?: string; passwordProtectionRemoved?: boolean }
      | undefined;
    const hwp5 = content?.format === 'hwp5';
    label.hidden = !hwp5;
    input.disabled = !hwp5 || state.status !== 'ready';
    protection.hidden = content?.passwordProtectionRemoved !== true;
    unprotected.disabled = protection.hidden || state.status !== 'ready';
  };
  /** The document that was being saved is still open, and the choice belongs to it. */
  const canAllowLayout = (savedDocumentId: string | null) => {
    if (disposed || !savedDocumentId) return false;
    const state = editor.getEditorState();
    return (
      state.documentId === savedDocumentId &&
      state.status === 'ready' &&
      (state.content as { format?: string } | undefined)?.format === 'hwp5' &&
      !input.disabled &&
      !label.hidden
    );
  };
  const unsubscribe = editor.registerStateListener(refresh);
  refresh();
  return {
    options(): SaveOptions {
      return {
        allowStaleLayout: !input.disabled && input.checked,
        allowUnprotectedOutput: !unprotected.disabled && unprotected.checked,
      };
    },
    /** The save was refused only because the lines are not laid out again. */
    refusedForLayout(error: unknown, savedDocumentId: string | null) {
      return (
        error instanceof Error &&
        error.message === 'LayoutReflowRequired' &&
        canAllowLayout(savedDocumentId)
      );
    },
    /** Records the answer for this document, so that later saves do not ask again. */
    allowLayout(savedDocumentId: string | null) {
      if (!canAllowLayout(savedDocumentId)) return false;
      input.checked = true;
      return true;
    },
    dispose() {
      disposed = true;
      unsubscribe();
      label.remove();
      protection.remove();
    },
  };
}
