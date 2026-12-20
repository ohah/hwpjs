import {
  hwp5CellPictureRun,
  hwpxCellPictureRun,
  pictureCellMembers,
  trailingCellPictures,
} from '../../../js/picture-cell-members.mjs';
// @ts-ignore Shared section margins and orientation used to lay out the page.
import { pageReferenceBoxes } from '../../../web/preview/page-reference-boxes.mjs';
// @ts-ignore Canonical Canvas unit conversion.
import { hwpUnitPixels } from '../../../web/preview/hwp-units.mjs';
// @ts-ignore Shared physical table margin source in HWPUNIT.
import { sourceTableCellInsetUnits } from '../../../web/preview/table-source-insets.mjs';
import type {
  HeadlessEditor,
  EditorState,
  EditorCommand,
  SelectionTarget,
  CommandResult,
} from '@hwpjs/core';
import {
  requireImageInsertProjection,
  currentImageInsertCaret,
  admitImageInsertTarget,
} from '../../../packages/core/src/commands/image-insert.ts';
import {
  captureInlineObjectCreateTarget,
  type InlineObjectCreateTarget,
} from '../../../packages/core/src/commands/inline-object-owner.ts';
import type { InlineObjectCaretCapture } from './inline-object-insert-port.ts';
import {
  checkedInsertImageBytes,
  checkedInsertImageSize,
  imageInsertError,
} from './image-insert-input.ts';
export interface DemoImageInsertPayload {
  readonly target: SelectionTarget | InlineObjectCreateTarget;
  readonly selectionVersion: number;
  readonly options: {
    readonly imageBytes: Uint8Array;
    readonly width: number;
    readonly height: number;
  };
}
export interface ImageInsertCore {
  INSERT_IMAGE_COMMAND?: EditorCommand<DemoImageInsertPayload>;
}
type Editor = Pick<
  HeadlessEditor,
  'getEditorState' | 'dispatchCommand' | 'registerStateListener' | 'getInlineObjectInsertTarget'
>;
interface CellBox {
  readonly growing?: true;
  readonly squeezeMaximum?: number;
  readonly width: number;
  readonly height: number;
}
interface SourceCell extends CellBox {
  readonly sourceLineWrap?: number;
  readonly listNode: number;
  readonly paragraphs: readonly number[];
}
interface TableSource {
  readonly section: number;
  readonly tableNode: number;
  readonly cells: readonly SourceCell[];
}
function imageCellBox(
  state: EditorState,
  target: SelectionTarget | InlineObjectCreateTarget,
  line: InlineObjectCaretCapture['cellLine'],
): CellBox | undefined {
  const hx = target.coordinateSpace === 'inline-object';
  const content = state.content as {
    paragraphs: readonly {
      section: number;
      paragraph: number;
      text: string;
      tableCell?: { tableNode: number; listNode: number };
    }[];
    tables?: readonly TableSource[];
    pageSettings?: readonly { section_ordinal: number }[];
  };
  const section = hx ? target.address.section : target.section;
  if (hx && target.address.owner?.kind !== 'sourceCell') return;
  const paragraph = hx ? (target.address.paragraph ?? 0) - 1 : target.paragraph;
  const host = content.paragraphs.find((p) => p.section === section && p.paragraph === paragraph);
  const address = host?.tableCell;
  if (!address) return;
  const tables = content.tables?.filter(
    (t) => t.section === section && t.tableNode === address.tableNode,
  );
  if (tables?.length !== 1) throw Error('UnsupportedPictureInsertionHost');
  const cells = tables[0].cells.filter((c) => c.listNode === address.listNode);
  if (cells.length !== 1) throw Error('UnsupportedPictureInsertionHost');
  const [cell] = cells;
  const members = pictureCellMembers(content, cell, host, 'insert');
  if (!members) throw Error('UnsupportedPictureInsertionHost');
  const margins = sourceTableCellInsetUnits(tables[0], cell);
  if (!margins) throw Error('UnsupportedPictureInsertionHost');
  const [left, right, top, bottom] = margins;
  let width = cell.width - left - right;
  let siblingHeight = 0;
  if (members.some((row) => row.text.includes('\ufffc'))) {
    if (
      hx &&
      cell.sourceLineWrap !== 0 &&
      !(cell.sourceLineWrap === 1 && members.length === 1 && trailingCellPictures(host.text) >= 0)
    )
      throw Error('UnsupportedPictureInsertionHost');
    const run = hx
      ? hwpxCellPictureRun(content, host, members)
      : hwp5CellPictureRun(content, host, members);
    if (!run) throw Error('UnsupportedPictureInsertionHost');
    siblingHeight = run.siblingHeight;
    width -= run.width;
    if (width <= 0) throw Error('InvalidPictureInsertionSize');
  }
  let squeezeMaximum: number | undefined;
  if (hx && cell.sourceLineWrap === 1) {
    if (cell.paragraphs.length !== 1 || target.address.unit !== host.text.length)
      throw Error('SqueezedPictureRequiresEnd');
    if (host.text) {
      if (!line || line.tableNode !== address.tableNode || line.listNode !== address.listNode)
        throw Error('UnsupportedPictureInsertionHost');
      squeezeMaximum = Math.min(host.text.startsWith('\ufffc') ? width : width - 1, line.maximum);
      width = Math.min(squeezeMaximum, line.suggested);
    }
  }
  const squeeze = squeezeMaximum === undefined ? {} : { squeezeMaximum };
  const height = cell.height - top - bottom - (hx ? 0 : siblingHeight);
  // Some HWPX rows store only their padding. Give the picture
  // the same indivisible page limit as the writer, without shrinking it to zero.
  if (hx && cell.height > 0 && (height === 0 || siblingHeight > 0)) {
    const pages = content.pageSettings?.filter((p) => p.section_ordinal === section);
    if (pages?.length !== 1) throw Error('UnsupportedPictureInsertionHost');
    const page = pageReferenceBoxes(pages[0], { x: 0, y: 0 });
    if (page.state !== 'placed') throw Error('UnsupportedPictureInsertionHost');
    const limit =
      Math.round(page.boxes.page.height / hwpUnitPixels(1)) - top - bottom - siblingHeight;
    if (height !== 0)
      return Object.freeze(checkedInsertImageSize({ width, height: Math.min(height, limit) }));
    return Object.freeze({
      ...checkedInsertImageSize({ width, height: limit }),
      growing: true as const,
      ...squeeze,
    });
  }
  return Object.freeze({ ...checkedInsertImageSize({ width, height }), ...squeeze });
}
export interface ImageInsertCapture {
  readonly state: EditorState;
  readonly target: SelectionTarget | InlineObjectCreateTarget;
  readonly caret: InlineObjectCaretCapture;
  readonly cellBox?: CellBox;
}
export function createImageInsertPort(
  editor: Editor,
  core: ImageInsertCore,
  captureCaret: () => InlineObjectCaretCapture | null,
) {
  let busy = false;
  const captures = new WeakSet<ImageInsertCapture>();
  function admission(state: EditorState) {
    const content = state.content as Record<string, unknown> | undefined;
    if (state.status !== 'ready') throw Error('EditorNotReady');
    if (state.historyRecoveryRequired) throw Error('HistoryRecoveryRequired');
    if (content?.readOnly || (state.capabilities as any)?.readOnly) throw Error('ReadOnlyDocument');
    requireImageInsertProjection(content);
    if (
      state.nativeHistoryStats?.protocolVersion !== 2 ||
      !Number.isSafeInteger(state.nativeHistoryRevision) ||
      state.nativeHistoryRevision! < 0 ||
      state.nativeHistoryRevision! >= 0xffffffff
    )
      throw Error('HistoryV2Required');
    if (!core.INSERT_IMAGE_COMMAND || content?.imageInsertionAvailable !== true)
      throw Error('ImageInsertionUnavailable');
    if (!['hwp5', 'hwpx'].includes(String(content.format)))
      throw Error('UnsupportedPictureInsertionHost');
    return content;
  }
  function presentation() {
    try {
      if (busy) return { enabled: false, reason: '그림을 삽입하고 있습니다.' };
      const state = editor.getEditorState(),
        content = admission(state),
        caret = captureCaret();
      if (!caret || caret.state !== state || !caret.current() || editor.getEditorState() !== state)
        throw Error('CompositionBlocked');
      if (content.format === 'hwp5') {
        const target = state.selection as SelectionTarget;
        currentImageInsertCaret(state, target, state.stateVersion);
      } else if (
        content.inlineObjectPlacementVersion !== 1 ||
        typeof editor.getInlineObjectInsertTarget !== 'function'
      )
        throw Error('ImageInsertionUnavailable');
      return { enabled: true, surfaceSelection: true };
    } catch (error) {
      return { enabled: false, reason: imageInsertError(error) };
    }
  }
  const current = (capture: ImageInsertCapture) => {
    try {
      if (
        !captures.has(capture) ||
        editor.getEditorState() !== capture.state ||
        !capture.caret.current()
      )
        return false;
      admission(capture.state);
      return editor.getEditorState() === capture.state;
    } catch {
      return false;
    }
  };
  return {
    presentation,
    subscribe: (listener: () => void) => editor.registerStateListener(listener),
    current,
    async capture(): Promise<ImageInsertCapture> {
      if (busy) throw Error('StaleImageInsert');
      const state = editor.getEditorState(),
        content = admission(state),
        caret = captureCaret();
      if (!caret || caret.state !== state || !caret.current()) throw Error('CompositionBlocked');
      let target: SelectionTarget | InlineObjectCreateTarget;
      if (content.format === 'hwpx') {
        if (
          content.inlineObjectPlacementVersion !== 1 ||
          typeof editor.getInlineObjectInsertTarget !== 'function'
        )
          throw Error('ImageInsertionUnavailable');
        target = captureInlineObjectCreateTarget(
          await editor.getInlineObjectInsertTarget(caret.selector, caret.unit, {
            affinity: caret.affinity ?? 'forward',
          }),
        );
        if (
          target.address.expected_text !== caret.expected_text ||
          target.address.unit !== caret.unit ||
          (target.address.affinity ?? 'forward') !== (caret.affinity ?? 'forward')
        )
          throw Error('StaleImageInsert');
        admitImageInsertTarget(state, target, state.stateVersion);
      } else {
        target = state.selection as SelectionTarget;
        currentImageInsertCaret(state, target, state.stateVersion);
      }
      if (
        editor.getEditorState() !== state ||
        !caret.current() ||
        editor.getEditorState() !== state
      )
        throw Error('StaleImageInsert');
      const cellBox = imageCellBox(state, target, caret.cellLine);
      const capture = Object.freeze({ state, target, caret, ...(cellBox && { cellBox }) });
      captures.add(capture);
      return capture;
    },
    async insert(
      capture: ImageInsertCapture,
      options: DemoImageInsertPayload['options'],
    ): Promise<CommandResult> {
      if (busy || !current(capture)) throw Error('StaleImageInsert');
      const size = checkedInsertImageSize(options),
        imageBytes = checkedInsertImageBytes(options.imageBytes);
      if (!current(capture)) throw Error('StaleImageInsert');
      if (
        capture.cellBox?.squeezeMaximum !== undefined &&
        size.width > capture.cellBox.squeezeMaximum
      )
        throw Error('SqueezedPictureTooWide');
      captures.delete(capture);
      busy = true;
      try {
        return await editor.dispatchCommand(core.INSERT_IMAGE_COMMAND!, {
          target: capture.target,
          selectionVersion: capture.state.stateVersion,
          options: { ...size, imageBytes },
        });
      } finally {
        busy = false;
      }
    },
  };
}
