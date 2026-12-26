import {
  getSelectionClipboard,
  SPLICE_TEXT_COMMAND,
  type HeadlessEditor,
  type CommandResult,
  type SelectionClipboard,
} from '@hwpjs/core';
import type {
  DemoAction,
  DemoCommand,
  DemoShellState,
  ActionAvailability,
} from './shell-contract.ts';
import { canCopyPicture, copyPicture, type SelectedPictureSource } from './picture-clipboard.ts';

export interface PlainTextClipboard {
  readText?: () => Promise<string>;
  writeText?: (text: string) => Promise<void>;
}
interface ClipboardPort extends PlainTextClipboard {
  read?: () => Promise<readonly Pick<ClipboardItem, 'types' | 'getType'>[]>;
  write?: (items: ClipboardItem[]) => Promise<void>;
}

// One explicit read. Never fetch HTML, retry a denied read, or turn an
// image-only clipboard into an empty text replacement.
async function readPaste(
  clipboard: ClipboardPort,
  allowImage: boolean,
  checkSelection: () => void,
  offer?: (text: string, html: string) => unknown,
): Promise<string | Blob> {
  if (clipboard.readText && ((!allowImage && !offer) || !clipboard.read))
    return clipboard.readText();
  if (!clipboard.read) throw Error('ClipboardReadUnavailable');
  const items = await clipboard.read();
  checkSelection();
  for (const item of items) {
    if (!item.types.includes('text/plain')) continue;
    const plain = await item.getType('text/plain');
    checkSelection();
    const text = await plain.text();
    checkSelection();
    if (text && offer && item.types.includes('text/html')) {
      const html = await (await item.getType('text/html')).text();
      checkSelection();
      offer(text, html);
    }
    if (text) return text;
  }
  if (!allowImage || !items.some((item) => item.types.some((t) => t.startsWith('image/'))))
    throw Error('ClipboardEmpty');
  const [item] = items;
  const images = item.types.filter((t) => t.startsWith('image/'));
  const [type] = images;
  if (items.length !== 1 || images.length !== 1 || (type !== 'image/png' && type !== 'image/jpeg'))
    throw Error('PNG 또는 JPEG 그림 한 장을 복사한 뒤 붙여넣으세요.');
  const image = await item.getType(type);
  checkSelection();
  if (image.type !== type) throw Error('클립보드 그림 형식을 확인할 수 없습니다.');
  return image;
}
/** Writes the text with its look where the clipboard takes HTML. */
async function writeCopy(
  clipboard: ClipboardPort,
  text: string,
  kept: { text: string; html: string } | null | undefined,
): Promise<void> {
  const Item = globalThis.ClipboardItem;
  if (!clipboard.write || !Item || kept?.text !== text) return clipboard.writeText!(text);
  await clipboard.write([
    new Item({
      'text/plain': new Blob([text], { type: 'text/plain' }),
      'text/html': new Blob([kept.html], { type: 'text/html' }),
    }),
  ]);
}
/** The HTML of the clipboard, or an empty text. */
async function readHtml(clipboard: ClipboardPort | null | undefined): Promise<string> {
  for (const item of (await clipboard?.read?.()) ?? [])
    if (item.types.includes('text/html')) return (await item.getType('text/html')).text();
  return '';
}
interface TextPasteCapture {
  current(): boolean;
  paste(text: string): boolean;
}
interface CellBlockEdit {
  readonly writable: boolean;
  current(): boolean;
  copy(clipboard: ClipboardPort, cut?: boolean): Promise<void>;
  paste(text: string): void;
}
export interface SurfaceClipboardPort {
  captureCellBlockEdit?(): CellBlockEdit | null;
  captureCreatedCellPaste?(): TextPasteCapture | null;
  captureParagraphRangePaste?(): TextPasteCapture | null;
  captureBodyMultilinePaste?(): TextPasteCapture | null;
  /** The look of the selected text, kept for a paste. */
  keepSelection?(): { text: string; html: string } | null;
  offerPaste?(text: string, html: string): boolean;
  captureStyledPaste?(): TextPasteCapture | null;
  canTransferSelection?(cut?: boolean, clipboard?: PlainTextClipboard | null): boolean;
  selectionHoldsObject?(): boolean;
  /** The selected picture. Text and other objects are not selected then. */
  captureSelectedPicture?(): SelectedPictureSource | null;
  /** The selected shape, chart or equation. */
  captureSelectedObject?(): {
    canRemove(): boolean;
    remove(): boolean;
    copy(clipboard: ClipboardPort): Promise<void>;
  } | null;
  canPasteObject?(): boolean;
  copiedObjectIsCertain?(): boolean;
  pasteObject?(html: string | null): boolean;
  forgetCopiedObject?(): void;
  captureTransferSelection?(options: {
    cut?: boolean;
    clipboard?: PlainTextClipboard | null;
    onStatus?: (message: string) => void;
    onResult?: (result: CommandResult) => void;
  }): (() => Promise<boolean>) | null;
  transferSelection?(options: {
    cut?: boolean;
    clipboard?: PlainTextClipboard | null;
    onStatus?: (message: string) => void;
    onResult?: (result: CommandResult) => void;
  }): Promise<boolean>;
}
export interface ClipboardBridgeOptions {
  readonly editor: Pick<HeadlessEditor, 'getEditorState' | 'dispatchCommand' | 'update'>;
  /** Injectable platform port. null explicitly disables clipboard access. */
  readonly clipboard?: ClipboardPort | null;
  readonly captureImagePaste?: () => ((image: Blob) => Promise<void>) | null;
  readonly onPresentationChange?: () => void;
  readonly getSurface?: () => SurfaceClipboardPort | undefined;
  readonly onStatus: (message: string) => void;
  readonly onResult?: (result: CommandResult) => void;
  readonly onReadDenied?: () => void;
}
/** A plain-text clipboard would lose the objects of a cut, so they stay where they are. */
const HOLDS_OBJECT = 'ClipboardObjectSelectionUnsupported';
/** Framework-neutral clipboard bridge. No DOM selection, runtime port or Native facade. */
export function createClipboardBridge(options: ClipboardBridgeOptions) {
  const { editor, onStatus, onResult } = options;
  let pending = false,
    closed = false;
  const platform = () =>
    options.clipboard === undefined ? globalThis.navigator?.clipboard : options.clipboard;
  const supported = (command: string): command is 'copy' | 'cut' | 'paste' =>
    ['copy', 'cut', 'paste'].includes(command);
  function reason(
    command: 'copy' | 'cut' | 'paste',
    selection: SelectionClipboard,
    ownedPending = false,
  ): string | null {
    if (closed) return 'ClipboardDisposed';
    if (pending && !ownedPending) return 'ClipboardPending';
    if (command === 'cut' && surfaceLane('copy', selection)?.selectionHoldsObject?.())
      return HOLDS_OBJECT;
    const selectionReason =
      command === 'copy'
        ? selection.copyReason
        : command === 'cut'
          ? (selection.copyReason ?? selection.editReason)
          : selection.replaceReason;
    if (selectionReason) return selectionReason;
    if (!selection.target) return 'MissingSelection';
    const clipboard = platform();
    if (command === 'paste') {
      if (typeof clipboard?.readText !== 'function' && typeof clipboard?.read !== 'function')
        return 'ClipboardReadUnavailable';
    } else if (typeof clipboard?.writeText !== 'function') return 'ClipboardWriteUnavailable';
    return null;
  }
  function surfaceLane(command: 'copy' | 'cut' | 'paste', selection: SelectionClipboard) {
    if (command === 'paste' || closed || selection.copyReason !== 'MissingSelection')
      return undefined;
    const surface = options.getSurface?.();
    if (
      !surface?.captureTransferSelection ||
      surface.canTransferSelection?.(command === 'cut', platform()) !== true ||
      typeof platform()?.writeText !== 'function' ||
      options.getSurface?.() !== surface
    )
      return undefined;
    return surface;
  }
  function pictureLane(command: 'copy' | 'cut' | 'paste', selection: SelectionClipboard) {
    if (command === 'paste' || closed || pending || selection.copyReason !== 'MissingSelection')
      return null;
    if (!canCopyPicture(platform())) return null;
    const picture = options.getSurface?.()?.captureSelectedPicture?.();
    return picture && (command === 'copy' || picture.canRemove()) ? picture : null;
  }
  function objectLane(command: 'copy' | 'cut' | 'paste', selection: SelectionClipboard) {
    if (command === 'paste' || closed || pending || selection.copyReason !== 'MissingSelection')
      return null;
    if (!canCopyPicture(platform())) return null;
    const object = options.getSurface?.()?.captureSelectedObject?.();
    return object && (command === 'copy' || object.canRemove()) ? object : null;
  }
  /** An object goes beside a selected one too, where no text can be pasted. */
  function objectPasteLane(command: string) {
    if (command !== 'paste' || closed || pending) return null;
    const surface = options.getSurface?.();
    return surface?.canPasteObject?.() === true ? surface : null;
  }
  function surfacePasteLane(command: string, selection: SelectionClipboard) {
    if (closed || pending || command !== 'paste' || selection.replaceReason !== 'MissingSelection')
      return null;
    const clipboard = platform();
    if (typeof clipboard?.readText !== 'function' && typeof clipboard?.read !== 'function')
      return null;
    const surface = options.getSurface?.();
    const created = surface?.captureCreatedCellPaste?.();
    const target = created ?? surface?.captureParagraphRangePaste?.();
    if (!target || !target.current() || surface !== options.getSurface?.()) return null;
    return { surface, target, clipboard, created: !!created };
  }
  /** A block of table cells takes all three commands itself. */
  function cellBlockReason(command: 'copy' | 'cut' | 'paste', block: CellBlockEdit) {
    const clipboard = platform();
    if (closed) return 'ClipboardDisposed';
    if (pending) return 'ClipboardPending';
    if (command !== 'copy' && !block.writable) return 'ReadOnlyDocument';
    if (command === 'paste')
      return clipboard?.readText || clipboard?.read ? null : 'ClipboardReadUnavailable';
    return clipboard?.writeText ? null : 'ClipboardWriteUnavailable';
  }
  function getPresentation(): Pick<DemoShellState, 'actions'> {
    const selection = getSelectionClipboard(editor.getEditorState());
    const actions: Partial<Record<DemoCommand, ActionAvailability>> = {};
    const block = options.getSurface?.()?.captureCellBlockEdit?.();
    for (const command of ['copy', 'cut', 'paste'] as const) {
      if (block) {
        const why = cellBlockReason(command, block);
        actions[command] = Object.freeze({
          enabled: why === null,
          reason: why ?? undefined,
          surfaceSelection: true as const,
        });
        continue;
      }
      const surface =
        !pending &&
        (surfaceLane(command, selection) ||
          pictureLane(command, selection) ||
          objectLane(command, selection) ||
          objectPasteLane(command) ||
          surfacePasteLane(command, selection));
      const why = surface ? null : reason(command, selection);
      actions[command] = Object.freeze({
        enabled: why === null,
        reason: why ?? undefined,
        ...(surface || why === HOLDS_OBJECT ? { surfaceSelection: true as const } : {}),
      });
    }
    return Object.freeze({ actions: Object.freeze(actions) });
  }
  function fresh(captured: SelectionClipboard): boolean {
    const current = getSelectionClipboard(editor.getEditorState());
    return !closed && current.stateVersion === captured.stateVersion && current.target !== null;
  }
  async function action(action: DemoAction): Promise<boolean> {
    if (!supported(action.command)) return false;
    const command = action.command;
    let statusReported = false;
    const reportStatus = (message: string) => {
      if (closed || statusReported) return;
      statusReported = true;
      onStatus(message);
    };
    if (command !== 'paste') options.getSurface?.()?.forgetCopiedObject?.();
    const block = options.getSurface?.()?.captureCellBlockEdit?.();
    if (block) {
      const why = cellBlockReason(command, block);
      if (why) {
        reportStatus(why);
        return true;
      }
      pending = true;
      options.onPresentationChange?.();
      try {
        if (command === 'paste')
          block.paste(
            (await readPaste(platform()!, false, () => {
              if (!block.current()) throw Error('SurfaceClipboardSelectionStale');
            })) as string,
          );
        else await block.copy(platform()!, command === 'cut');
      } catch (error) {
        const denied =
          error instanceof Error && ['NotAllowedError', 'SecurityError'].includes(error.name);
        reportStatus(
          denied
            ? `Clipboard${command === 'paste' ? 'Read' : 'Write'}PermissionDenied`
            : error instanceof Error
              ? error.message
              : String(error),
        );
        if (denied && command === 'paste') options.onReadDenied?.();
      } finally {
        pending = false;
        if (!closed) options.onPresentationChange?.();
      }
      return true;
    }
    let surfaceMessage: string | undefined;
    let surfaceResult: CommandResult | undefined;
    const state = editor.getEditorState();
    const selection = getSelectionClipboard(state);
    const picture = pictureLane(command, selection);
    if (picture) {
      pending = true;
      options.onPresentationChange?.();
      try {
        await copyPicture(picture, platform() as ClipboardPort);
        if (command === 'copy') reportStatus('그림을 복사했습니다.');
        else if (!picture.remove()) reportStatus('그림을 복사했지만 지우지 못했습니다.');
      } catch (error) {
        const denied = error instanceof Error && error.name === 'NotAllowedError';
        reportStatus(denied ? 'ClipboardWritePermissionDenied' : '그림을 복사하지 못했습니다.');
      } finally {
        pending = false;
        if (!closed) options.onPresentationChange?.();
      }
      return true;
    }
    const object = objectLane(command, selection);
    if (object) {
      pending = true;
      options.onPresentationChange?.();
      try {
        await object.copy(platform() as ClipboardPort);
        if (command === 'copy') reportStatus('개체를 복사했습니다.');
        else if (!object.remove()) reportStatus('개체를 복사했지만 지우지 못했습니다.');
      } catch (error) {
        const denied = error instanceof Error && error.name === 'NotAllowedError';
        reportStatus(denied ? 'ClipboardWritePermissionDenied' : '개체를 복사하지 못했습니다.');
      } finally {
        pending = false;
        if (!closed) options.onPresentationChange?.();
      }
      return true;
    }
    const objectPaste = objectPasteLane(command);
    if (objectPaste) {
      let taken = objectPaste.copiedObjectIsCertain?.() === true && objectPaste.pasteObject!(null);
      if (!taken) {
        pending = true;
        options.onPresentationChange?.();
        const html = await readHtml(platform()).catch(() => '');
        pending = false;
        if (closed) return true;
        options.onPresentationChange?.();
        taken = objectPaste === options.getSurface?.() && !!html && objectPaste.pasteObject!(html);
      }
      if (taken) return true;
    }
    const surface = !pending && surfaceLane(command, selection);
    const surfacePaste = surfacePasteLane(command, selection);
    const initial = surface || surfacePaste ? null : reason(command, selection);
    if (initial) {
      if (!closed) reportStatus(initial);
      return true;
    }
    // 외부 콜백이나 Core 갱신 전에 최초 Canvas 범위의 일회용 클로저를 확보한다.
    const transfer = surface
      ? surface.captureTransferSelection?.({
          cut: command === 'cut',
          clipboard: {
            writeText: (text) => writeCopy(platform()!, text, surface.keepSelection?.()),
          },
          onStatus: (message) => {
            surfaceMessage ??= message;
          },
          onResult: (result) => {
            surfaceResult = result;
          },
        })
      : undefined;
    if (surface && !transfer) {
      reportStatus('SurfaceClipboardSelectionStale');
      return true;
    }
    pending = true;
    let phase: 'read' | 'write' | 'editor' = 'editor';
    try {
      // Capture the Canvas caret before a composition flush can move it.
      const body =
        command === 'paste' &&
        selection.target &&
        selection.target.owner === `section:${selection.target.section}:body`
          ? options.getSurface?.()
          : undefined;
      const multiline = body?.captureBodyMultilinePaste?.();
      const reader = command === 'paste' ? options.getSurface?.() : undefined;
      const styled = surfacePaste ? null : reader?.captureStyledPaste?.();
      // A cell of a table that is not saved yet takes plain text only.
      const offer = surfacePaste?.created ? undefined : reader?.offerPaste?.bind(reader);
      const receive =
        command === 'paste' &&
        (surfacePaste
          ? surfacePaste.created &&
            surfacePaste.clipboard.read &&
            (state.content as Record<string, unknown> | undefined)
              ?.createdCellImageInsertionAvailable === true
          : selection.text === '' && platform()?.read)
          ? options.captureImagePaste?.()
          : null;
      options.onPresentationChange?.();
      if (closed) return true;
      await editor.update(() => {});
      if (closed) return true;
      if (surfacePaste) {
        const { surface, target, clipboard } = surfacePaste;
        const check = () => {
          if (closed || surface !== options.getSurface?.() || !target.current())
            throw Error('SurfaceClipboardSelectionStale');
        };
        check();
        phase = 'read';
        const text = await readPaste(clipboard, !!receive, check, offer);
        phase = 'editor';
        check();
        if (typeof text !== 'string') {
          if (!receive) throw Error('InvalidClipboardText');
          await receive(text);
          return true;
        }
        if (!text) throw Error('ClipboardEmpty');
        if (!target.paste(text)) reportStatus('SurfaceClipboardNotApplied');
        return true;
      }
      if (surface) {
        if (options.getSurface?.() !== surface) return true;
        phase = 'write';
        const transferred = await transfer!();
        if (!closed) {
          if (surfaceResult) {
            reportStatus(
              surfaceResult.error
                ? `${surfaceResult.status}: ${surfaceResult.error}`
                : (surfaceMessage ?? surfaceResult.status),
            );
            onResult?.(surfaceResult);
          } else if (surfaceMessage !== undefined) reportStatus(surfaceMessage);
          else if (!transferred) reportStatus('SurfaceClipboardNotApplied');
        }
        return true;
      }
      const captured = getSelectionClipboard(editor.getEditorState());
      // Revalidate after composition while keeping duplicate actions fenced.
      const why = reason(command, captured, true);
      if (why) throw Error(why);
      const clipboard = platform()!;
      let text = '';
      if (command === 'paste') {
        if (receive && !fresh(selection)) throw Error('StaleClipboardSelection');
        const checkSelection = () => {
          if (!fresh(captured)) throw Error('StaleClipboardSelection');
        };
        phase = 'read';
        const value = await readPaste(clipboard, !!receive, checkSelection, offer);
        phase = 'editor';
        checkSelection();
        if (typeof value !== 'string') {
          if (!receive) throw Error('InvalidClipboardText');
          await receive(value);
          return true;
        }
        text = value;
        if (!text.length) throw Error('ClipboardEmpty');
        if (reader === options.getSurface?.() && styled?.current() && styled.paste(text))
          return true;
        if (/[\r\n]/.test(text) && body?.captureBodyMultilinePaste) {
          if (body !== options.getSurface?.() || !fresh(selection) || !multiline?.current())
            throw Error('SurfaceClipboardSelectionStale');
          if (!multiline.paste(text)) reportStatus('SurfaceClipboardNotApplied');
          return true;
        }
      } else {
        phase = 'write';
        await writeCopy(clipboard, captured.text!, options.getSurface?.()?.keepSelection?.());
        phase = 'editor';
        if (!fresh(captured)) throw Error('ClipboardWrittenSelectionChanged');
        if (command === 'copy') {
          reportStatus('Copied');
          return true;
        }
      }
      if (closed) return true;
      const result = await editor.dispatchCommand(SPLICE_TEXT_COMMAND, {
        target: captured.target!,
        text,
        selectionVersion: captured.stateVersion,
      });
      if (closed) return true;
      reportStatus(result.error ? `${result.status}: ${result.error}` : result.status);
      onResult?.(result);
    } catch (error) {
      if (!closed) {
        const name = error instanceof Error ? error.name : '';
        const message = error instanceof Error ? error.message : String(error);
        const denied =
          (name === 'NotAllowedError' || name === 'SecurityError') && phase !== 'editor';
        reportStatus(
          denied ? `Clipboard${phase === 'read' ? 'Read' : 'Write'}PermissionDenied` : message,
        );
        if (denied && phase === 'read') options.onReadDenied?.();
      }
    } finally {
      pending = false;
      if (!closed) options.onPresentationChange?.();
    }
    return true;
  }
  return Object.freeze({
    action,
    getPresentation,
    dispose() {
      closed = true;
    },
  });
}
