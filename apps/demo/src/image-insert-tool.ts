import type { EditorState, HeadlessEditor } from '@hwpjs/core';
import type { ApartTextBox } from './apart-text-box.ts';
import type { InlineObjectCaretCapture } from './inline-object-insert-port.ts';
import {
  createImageInsertPort,
  type ImageInsertCore,
  type ImageInsertCapture,
} from './image-insert-port.ts';
import { createDialogLayer } from './dialog-layer.ts';
import type { PictureSizeDraft } from './object-properties-input.ts';
import {
  checkedInsertImageBytes,
  checkImageCellSize,
  fittedInsertImageSize,
  decodeInsertImageSize,
  imageInsertLimit,
  imageInsertError,
  insertImageMillimeters,
  insertImageSize,
} from './image-insert-input.ts';
import { copiedPictureSize } from './picture-clipboard.ts';
// @ts-ignore Pure HTML rules shared with the plain preview.
import { holdsObject } from '../../../web/preview/object-clipboard-html.mjs';
export function createImageInsertTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  core: ImageInsertCore;
  captureCaret: () => InlineObjectCaretCapture | null;
  /** Suggested space in the text of a box, a header or a note. */
  textBox?: (state: EditorState) => ApartTextBox | undefined;
  getDocumentInput?: () => HTMLTextAreaElement | null;
  onStatus: (text: string) => void;
  onPresentationChange?: () => void;
  onClose: () => void;
  decode?: (bytes: Uint8Array) => Promise<{ width: number; height: number }>;
}) {
  const port = createImageInsertPort(
    options.editor,
    options.core,
    options.captureCaret,
    options.textBox,
  );
  let disposed = false,
    opening = false,
    pending = false,
    epoch = 0;
  let active:
    | {
        layer: ReturnType<typeof createDialogLayer>;
        capture: ImageInsertCapture;
        invalidate: () => void;
      }
    | undefined;
  function close(restore = false) {
    const old = active;
    epoch++;
    active = undefined;
    old?.layer.destroy();
    if (restore && old && !disposed && options.editor.getEditorState() === old.capture.state)
      options.onClose();
    if (!disposed) options.onPresentationChange?.();
  }
  const unsubscribe = port.subscribe(() => {
    if (active && !pending && !port.current(active.capture)) active.invalidate();
    options.onPresentationChange?.();
  });
  function otherDialogOpen() {
    if (!options.root.querySelector('dialog:modal')) return false;
    options.onStatus('열린 창을 먼저 닫아주세요.');
    return true;
  }
  async function open(pasted?: Blob) {
    if (disposed || opening || pending) return;
    if (active) {
      active.layer.element.focus();
      return;
    }
    if (otherDialogOpen()) return;
    opening = true;
    const ticket = ++epoch;
    try {
      const capture = await port.capture();
      if (disposed || ticket !== epoch || otherDialogOpen()) return;
      if (!port.current(capture)) throw Error('StaleImageInsert');
      const layer = createDialogLayer(options.root, {
          role: 'image-insert-dialog',
          title: '그림 삽입',
          mode: 'modal',
          onDismiss: () => {
            if (!pending) close(true);
          },
        }),
        doc = options.root.ownerDocument;
      let imageBytes: Uint8Array | undefined,
        original: { width: number; height: number } | undefined,
        loading = false,
        invalid = false,
        composing = false,
        key229 = false,
        readSerial = 0,
        lastEdited: 'width' | 'height' = 'width';
      const dirty = { width: false, height: false };
      layer.body.className += ' hwp-dialog-fields';
      const fileLabel = doc.createElement('label');
      fileLabel.dataset.wide = '';
      fileLabel.textContent = pasted ? '다른 그림 파일 선택 ' : '그림 파일 ';
      const file = doc.createElement('input');
      file.type = 'file';
      file.accept = 'image/png,image/jpeg,.png,.jpg,.jpeg';
      file.dataset.role = 'image-insert-file';
      file.setAttribute(
        'aria-label',
        pasted ? '다른 그림 파일 선택 (PNG 또는 JPEG)' : 'PNG 또는 JPEG 그림 파일',
      );
      fileLabel.append(file);
      const dimensions = doc.createElement('p');
      dimensions.dataset.role = 'image-insert-source-size';
      dimensions.setAttribute('aria-live', 'polite');
      const hint = doc.createElement('p');
      hint.textContent =
        capture.cellBox?.squeezeMaximum !== undefined
          ? `PNG·JPEG, 최대 8 MiB. 글자와 그림을 한 줄에 맞춥니다. 글자가 차지하는 공간을 남겨 그림 크기를 제안합니다.`
          : capture.cellBox?.growing ||
              (capture.cellBox?.heightMaximum !== undefined &&
                capture.cellBox.heightMaximum > capture.cellBox.height)
            ? `PNG·JPEG, 최대 8 MiB. 남은 너비 ${insertImageMillimeters(capture.cellBox.width)} mm에 맞춥니다. 그림 높이에 따라 행이 늘어납니다.`
            : capture.cellBox?.apart
              ? `PNG·JPEG, 최대 8 MiB. 글 너비 ${insertImageMillimeters(capture.cellBox.width)} mm에 맞춰 그림 크기를 제안합니다.`
              : capture.cellBox
                ? `PNG·JPEG, 최대 8 MiB. 셀 안쪽 크기 ${insertImageMillimeters(capture.cellBox.width)} × ${insertImageMillimeters(capture.cellBox.height)} mm에 맞춰 그림 크기를 제안합니다.`
                : 'PNG·JPEG, 최대 8 MiB. 원본 비율을 유지해 최대 150 × 150 mm로 크기를 제안합니다. 본문에 맞게 크기를 조절하세요.';
      const fields = {} as Record<'width' | 'height', HTMLInputElement>;
      const sizes = doc.createElement('fieldset'),
        sizesTitle = doc.createElement('legend');
      sizesTitle.textContent = '크기';
      sizes.append(sizesTitle);
      for (const [name, labelText] of [
        ['width', '너비'],
        ['height', '높이'],
      ] as const) {
        const label = doc.createElement('label'),
          input = doc.createElement('input');
        label.textContent = labelText + ' (mm) ';
        input.type = 'text';
        input.inputMode = 'decimal';
        input.dataset.role = 'image-insert-' + name;
        input.setAttribute('aria-label', labelText + ' (mm)');
        fields[name] = input;
        label.append(input);
        sizes.append(label);
      }
      const lockLabel = doc.createElement('label'),
        lock = doc.createElement('input');
      lock.type = 'checkbox';
      lock.checked = true;
      lock.dataset.role = 'image-insert-ratio';
      lockLabel.append(lock);
      const lockText = doc.createElement('span');
      lockText.textContent = '가로·세로 비율 유지';
      lockLabel.append(lockText);
      const status = doc.createElement('p');
      status.dataset.role = 'image-insert-status';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      const submit = doc.createElement('button'),
        cancel = doc.createElement('button');
      submit.type = cancel.type = 'button';
      submit.textContent = '삽입';
      submit.dataset.role = 'image-insert-confirm';
      cancel.textContent = '취소';
      cancel.dataset.role = 'image-insert-cancel';
      sizes.append(lockLabel);
      layer.body.append(fileLabel, hint, dimensions, sizes, status);
      layer.footer.append(submit, cancel);
      layer.setDefaultButton(submit);
      const owned = () => !disposed && ticket === epoch && active?.layer === layer;
      const current = () => owned() && !invalid && port.current(capture);
      const draft = (): PictureSizeDraft => ({
        width: fields.width.value,
        height: fields.height.value,
        dirty: { ...dirty },
        ...(lock.checked && (dirty.width || dirty.height) ? { aspectRatio: lastEdited } : {}),
      });
      const refresh = () => {
        if (!owned()) return;
        const ready = current() && !pending && !loading && !composing && !key229;
        let valid = false;
        if (ready && original && imageBytes) {
          try {
            const input = draft();
            const size = insertImageSize(input, original);
            if (input.aspectRatio) {
              const other = input.aspectRatio === 'width' ? 'height' : 'width';
              fields[other].value = insertImageMillimeters(size[other]);
              dirty[other] = true;
            }
            checkImageCellSize(size, capture.cellBox);
            valid = true;
            const message = '크기를 확인한 뒤 삽입하세요.';
            if (status.textContent !== message) status.textContent = message;
          } catch (error) {
            status.textContent = imageInsertError(error, capture.cellBox);
          }
        }
        const settled = submit.disabled && valid;
        submit.disabled = !valid;
        // Enter would open the list of files once more.
        if (settled && doc.activeElement === file) submit.focus();
        file.disabled = invalid || pending || composing || key229;
        for (const field of Object.values(fields))
          field.disabled = invalid || pending || loading || !original;
        lock.disabled = invalid || pending || loading || !original;
        cancel.disabled = pending;
      };
      const invalidate = () => {
        invalid = true;
        imageBytes = undefined;
        readSerial++;
        status.textContent = imageInsertError(Error('StaleImageInsert'));
        refresh();
      };
      active = { layer, capture, invalidate };
      function readFile(selected: Blob | undefined, fromClipboard = false) {
        const serial = ++readSerial;
        loading = false;
        imageBytes = undefined;
        original = undefined;
        dimensions.textContent = '';
        fields.width.value = fields.height.value = '';
        dirty.width = dirty.height = false;
        if (!current()) {
          invalidate();
          return;
        }
        if (composing || key229) {
          status.textContent = imageInsertError(Error('CompositionBlocked'));
          refresh();
          return;
        }
        if (!selected) {
          status.textContent = '그림 파일을 선택하세요.';
          refresh();
          return;
        }
        if (selected.size < 1 || selected.size > imageInsertLimit) {
          status.textContent = imageInsertError(Error('ImageByteLimitExceeded'));
          refresh();
          return;
        }
        loading = true;
        status.textContent = '그림을 읽고 있습니다.';
        refresh();
        void (async () => {
          try {
            const bytes = checkedInsertImageBytes(new Uint8Array(await selected.arrayBuffer()));
            if (!current() || serial !== readSerial) return;
            const decoded = await (options.decode ?? decodeInsertImageSize)(bytes);
            if (!current() || serial !== readSerial) return;
            const box = capture.cellBox,
              kept = fromClipboard ? copiedPictureSize(decoded) : null;
            const size =
              kept && (!box || (kept.width <= box.width && kept.height <= box.height))
                ? kept
                : fittedInsertImageSize(decoded.width, decoded.height, box);
            imageBytes = bytes;
            original = size;
            fields.width.value = insertImageMillimeters(size.width);
            fields.height.value = insertImageMillimeters(size.height);
            dimensions.textContent = `${fromClipboard ? '클립보드 그림 · ' : ''}원본 ${decoded.width} × ${decoded.height} 픽셀`;
          } catch (error) {
            if (owned() && serial === readSerial)
              status.textContent = imageInsertError(error, capture.cellBox);
          } finally {
            if (owned() && serial === readSerial) {
              loading = false;
              if (!current()) invalidate();
              refresh();
            }
          }
        })();
      }
      file.addEventListener('change', () => readFile(file.files?.[0]));
      for (const key of ['width', 'height'] as const)
        fields[key].addEventListener('input', () => {
          dirty[key] = true;
          lastEdited = key;
          refresh();
        });
      lock.addEventListener('change', refresh);
      layer.element.addEventListener('compositionstart', () => {
        composing = true;
        refresh();
      });
      layer.element.addEventListener('compositionend', () => {
        composing = false;
        key229 = false;
        refresh();
      });
      layer.element.addEventListener('keydown', (event) => {
        if ((event as KeyboardEvent).isComposing || (event as KeyboardEvent).keyCode === 229) {
          key229 = true;
          refresh();
        }
      });
      layer.element.addEventListener('keyup', (event) => {
        if (!(event as KeyboardEvent).isComposing && (event as KeyboardEvent).keyCode !== 229) {
          key229 = false;
          refresh();
        }
      });
      submit.addEventListener('click', () => {
        if (submit.disabled || pending || !current() || !imageBytes || !original) return;
        let size;
        try {
          size = insertImageSize(draft(), original);
          checkImageCellSize(size, capture.cellBox);
        } catch (error) {
          status.textContent = imageInsertError(error, capture.cellBox);
          return;
        }
        pending = true;
        refresh();
        options.onPresentationChange?.();
        void (async () => {
          try {
            const result = await port.insert(capture, { ...size, imageBytes });
            if (!owned()) return;
            const now = options.editor.getEditorState();
            if (
              now.documentId !== capture.state.documentId ||
              now.generation !== capture.state.generation
            ) {
              close();
              return;
            }
            options.onStatus(
              result.status === 'committed-with-snapshot'
                ? '그림을 삽입했습니다.'
                : result.status === 'committed-refresh-required'
                  ? '그림 삽입 결과의 표시를 확인해야 합니다. 다시 삽입하지 마세요.'
                  : imageInsertError(result.error),
            );
            close();
            options.onClose();
          } catch {
            if (owned()) {
              const now = options.editor.getEditorState();
              if (
                now.documentId === capture.state.documentId &&
                now.generation === capture.state.generation
              )
                options.onStatus('삽입 결과를 확인할 수 없습니다. 문서를 확인한 뒤 진행하세요.');
              close();
            }
          } finally {
            pending = false;
            if (!disposed) options.onPresentationChange?.();
          }
        })();
      });
      cancel.addEventListener('click', () => {
        if (!pending) close(true);
      });
      refresh();
      layer.show(file);
      if (pasted && owned()) readFile(pasted, true);
    } catch (error) {
      if (!disposed && ticket === epoch) options.onStatus(imageInsertError(error));
    } finally {
      opening = false;
      if (!disposed) options.onPresentationChange?.();
    }
  }
  function editableCaret(input: HTMLTextAreaElement) {
    return !input.readOnly && !input.disabled && input.selectionStart === input.selectionEnd;
  }
  // The browser only grants file access during the paste event. Keep the
  // File, never the DataTransfer, across the async ownership check.
  function paste(event: ClipboardEvent) {
    if (disposed || event.defaultPrevented || !event.cancelable) return;
    const input = options.getDocumentInput?.();
    if (!input || event.target !== input || input.ownerDocument.activeElement !== input) return;
    const data = event.clipboardData;
    if (!data?.files?.length || data.getData('text/plain')) return;
    // A picture of this editor goes in as it was. A table that is not saved yet takes the image.
    if (holdsObject(data.getData('text/html')) && !options.captureCaret()?.selector.created_cell)
      return;
    // Never pass a file-only paste to the text editor as an empty replacement.
    event.preventDefault();
    event.stopPropagation();
    if (!editableCaret(input)) {
      options.onStatus('편집할 수 있는 위치에 커서를 놓은 뒤 그림을 붙여넣으세요.');
      return;
    }
    const image = data.files[0];
    if (data.files.length !== 1 || (image.type !== 'image/png' && image.type !== 'image/jpeg')) {
      options.onStatus('PNG 또는 JPEG 그림 한 장을 복사한 뒤 붙여넣으세요.');
      return;
    }
    void open(image);
  }
  if (options.getDocumentInput) options.root.addEventListener('paste', paste, true);
  function presentation(): { enabled: boolean; reason?: string } {
    return disposed || pending || opening || active
      ? { enabled: false, reason: '그림 삽입 창에서 진행하거나 취소하세요.' }
      : port.presentation();
  }
  return {
    open: () => open(),
    /** Opens the window with a picture that was dropped on the screen. */
    openWith(file: Blob) {
      const { enabled, reason } = presentation();
      if (enabled) void open(file);
      else options.onStatus(reason ?? '그림을 넣을 위치에 커서를 놓은 뒤 다시 끌어다 놓으세요.');
    },
    // A menu click takes focus away from the textarea. Keep the original
    // Canvas caret across the clipboard permission prompt and data transfer.
    capturePaste() {
      const input = options.getDocumentInput?.();
      if (!input || !editableCaret(input) || disposed || opening || pending || active) return null;
      const caret = options.captureCaret();
      if (!caret || !caret.current()) return null;
      if (
        caret.selector.created_cell &&
        (caret.state.content as Record<string, unknown>)?.createdCellImageInsertionAvailable !==
          true
      )
        return null;
      const ticket = epoch;
      return async (image: Blob) => {
        if (
          disposed ||
          ticket !== epoch ||
          input !== options.getDocumentInput?.() ||
          !editableCaret(input) ||
          options.editor.getEditorState() !== caret.state ||
          !caret.current()
        )
          throw Error('StaleClipboardSelection');
        await open(image);
      };
    },
    presentation,
    dispose() {
      disposed = true;
      if (options.getDocumentInput) options.root.removeEventListener('paste', paste, true);
      unsubscribe();
      close();
    },
  };
}
