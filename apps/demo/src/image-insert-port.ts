import { hwp5CellSpace, hwp5SourceCell } from '../../../web/preview/hwp5-inline-cell-box.mjs';
import {
  hwpxCellPictureRun,
  pictureCellMembers,
  trailingCellPictures,
} from '../../../js/picture-cell-members.mjs';
// @ts-ignore Page declarations of HWP5 in the shared form.
import { hwp5PageGeometry } from '../../../web/preview/hwp5-page-geometry.mjs';
// @ts-ignore Shared section margins and orientation used to lay out the page.
import { pageReferenceBoxes } from '../../../web/preview/page-reference-boxes.mjs';
// @ts-ignore Canonical Canvas unit conversion.
import { hwpUnitPixels } from '../../../web/preview/hwp-units.mjs';
// @ts-ignore Shared physical table margin source in HWPUNIT.
import { sourceTableCellInsetUnits } from '../../../web/preview/table-source-insets.mjs';
import type {
  HeadlessEditor,
  CreatedCellTextTarget,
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
import { isCaretText, type InlineObjectCaretCapture } from './inline-object-insert-port.ts';
import {
  type ImageCellBox as CellBox,
  checkImageCellSize,
  checkedInsertImageBytes,
  checkedInsertImageSize,
  imageInsertError,
} from './image-insert-input.ts';
export interface DemoImageInsertPayload {
  readonly target: SelectionTarget | InlineObjectCreateTarget | CreatedCellTextTarget;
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
  | 'getEditorState'
  | 'dispatchCommand'
  | 'registerStateListener'
  | 'getInlineObjectInsertTarget'
  | 'getCreatedCellTextTarget'
>;
interface SourceCell {
  readonly width: number;
  readonly height: number;
  readonly sourceLineWrap?: number;
  readonly listNode: number;
  readonly paragraphs: readonly number[];
}
interface TableSource {
  readonly section: number;
  readonly tableNode: number;
  readonly cells: readonly SourceCell[];
}
interface CreatedTable {
  readonly section: number;
  readonly identity: string;
  readonly cells: readonly {
    row: number;
    column: number;
    width: number;
    height: number;
    createdCellInsets?: { effective: readonly number[] };
  }[];
}
function createdCellBox(
  state: EditorState,
  section: number,
  { identity, row, column }: { identity: string; row: number; column: number },
): CellBox {
  const content = state.content as PageDeclarations & {
    createdTables?: readonly CreatedTable[];
  };
  if ((state.content as Record<string, unknown>).createdCellImageInsertionAvailable !== true)
    throw Error('UnsupportedPictureInsertionHost');
  const tables = content.createdTables?.filter(
    (t) => t.section === section && t.identity === identity,
  );
  if (tables?.length !== 1) throw Error('UnsupportedPictureInsertionHost');
  const cells = tables[0].cells.filter((c) => c.row === row && c.column === column);
  const cell = cells.length === 1 ? cells[0] : undefined;
  const margins = cell?.createdCellInsets?.effective;
  if (
    !cell ||
    !margins ||
    margins.length !== 4 ||
    !margins.every((n) => Number.isSafeInteger(n) && n >= 0)
  )
    throw Error('UnsupportedPictureInsertionHost');
  const [left, right, top, bottom] = margins;
  return growingCellBox(
    content,
    section,
    cell.width - left - right,
    cell.height,
    top + bottom,
    0,
    {},
  );
}
function imageCellBox(
  state: EditorState,
  target: SelectionTarget | InlineObjectCreateTarget,
  line: InlineObjectCaretCapture['cellLine'],
): CellBox | undefined {
  const hx = target.coordinateSpace === 'inline-object';
  const content = state.content as PageDeclarations & {
    paragraphs: readonly {
      section: number;
      paragraph: number;
      text: string;
      tableCell?: { tableNode: number; listNode: number };
    }[];
    tables?: readonly TableSource[];
  };
  const section = hx ? target.address.section : target.section;
  if (hx && target.address.owner?.kind === 'createdCell')
    return createdCellBox(state, section, target.address.owner);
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
  if (!hx) {
    if (!hwp5SourceCell(content, host)) throw Error('UnsupportedPictureInsertionHost');
    const space = hwp5CellSpace(content, host, target.startUnit);
    if (!space) throw Error('InvalidPictureInsertionSize');
    const { width, height, insets } = space;
    return growingCellBox(content, section, width, height + insets, insets, 0, {});
  }
  const margins = sourceTableCellInsetUnits(tables[0], cell);
  if (!margins) throw Error('UnsupportedPictureInsertionHost');
  const [left, right, top, bottom] = margins;
  const members = pictureCellMembers(content, cell, host);
  if (!members) throw Error('UnsupportedPictureInsertionHost');
  let width = cell.width - left - right;
  let siblingHeight = 0;
  if (members.some((row) => row.text.includes('\ufffc'))) {
    if (
      cell.sourceLineWrap !== 0 &&
      !(cell.sourceLineWrap === 1 && members.length === 1 && trailingCellPictures(host.text) >= 0)
    )
      throw Error('UnsupportedPictureInsertionHost');
    const run = hwpxCellPictureRun(content, host, members, target.address.unit);
    if (!run) throw Error('UnsupportedPictureInsertionHost');
    siblingHeight = run.siblingHeight;
    width -= run.width;
    if (width <= 0) throw Error('InvalidPictureInsertionSize');
  }
  let squeezeMaximum: number | undefined;
  if (cell.sourceLineWrap === 1) {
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
  return growingCellBox(content, section, width, cell.height, top + bottom, siblingHeight, squeeze);
}

interface PageDeclarations {
  readonly format: string;
  readonly pageSettings?: readonly { section_ordinal: number }[];
  readonly pageSources?: readonly { section: number }[];
}
function sectionPage(content: PageDeclarations, section: number) {
  try {
    const pages =
      content.format === 'hwp5'
        ? content.pageSources?.filter((p) => p.section === section).map(hwp5PageGeometry)
        : content.pageSettings?.filter((p) => p.section_ordinal === section);
    return pages?.length === 1 ? pages[0] : undefined;
  } catch {
    return;
  }
}

function growingCellBox(
  content: PageDeclarations,
  section: number,
  width: number,
  storedHeight: number,
  verticalInsets: number,
  siblingHeight: number,
  squeeze: Pick<CellBox, 'squeezeMaximum'>,
): CellBox {
  const height = storedHeight - verticalInsets;
  // A stored row height is a useful suggestion. The row can grow up to the
  // body height minus insets and the other picture lines.
  const page = pageReferenceBoxes(sectionPage(content, section), { x: 0, y: 0 });
  if (page.state !== 'placed') {
    if (height === 0 || siblingHeight > 0) throw Error('UnsupportedPictureInsertionHost');
    return Object.freeze({ ...checkedInsertImageSize({ width, height }), ...squeeze });
  }
  if (storedHeight < 0 || height < 0) throw Error('InvalidPictureInsertionSize');
  const limit =
    Math.round(page.boxes.page.height / hwpUnitPixels(1)) - verticalInsets - siblingHeight;
  return Object.freeze({
    ...checkedInsertImageSize({ width, height: height === 0 ? limit : Math.min(height, limit) }),
    heightMaximum: limit,
    ...(height === 0 ? { growing: true as const } : {}),
    ...squeeze,
  });
}
export interface ImageInsertCapture {
  readonly state: EditorState;
  readonly target: SelectionTarget | InlineObjectCreateTarget | CreatedCellTextTarget;
  readonly caret: InlineObjectCaretCapture;
  readonly cellBox?: CellBox;
}
export function createImageInsertPort(
  editor: Editor,
  core: ImageInsertCore,
  captureCaret: () => InlineObjectCaretCapture | null,
  textBox: (state: EditorState) => CellBox | undefined = () => undefined,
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
        if (caret.selector.created_cell) {
          if (typeof editor.getCreatedCellTextTarget !== 'function')
            throw Error('ImageInsertionUnavailable');
          createdCellBox(state, caret.selector.section, caret.selector.created_cell);
        } else {
          const target = state.selection as SelectionTarget;
          currentImageInsertCaret(state, target, state.stateVersion);
        }
      } else if (
        content.inlineObjectPlacementVersion !== 1 ||
        (caret.selector.created_cell && content.createdCellImageInsertionAvailable !== true) ||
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
      let target: ImageInsertCapture['target'];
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
          target.address.section !== caret.selector.section ||
          (caret.selector.created_cell
            ? target.address.owner.kind !== 'createdCell' ||
              target.address.owner.identity !== caret.selector.created_cell.identity ||
              target.address.owner.row !== caret.selector.created_cell.row ||
              target.address.owner.column !== caret.selector.created_cell.column
            : target.address.paragraph !== caret.selector.paragraph) ||
          !isCaretText(target.address.expected_text, caret) ||
          target.address.unit !== caret.unit ||
          (target.address.affinity ?? 'forward') !== (caret.affinity ?? 'forward')
        )
          throw Error('StaleImageInsert');
        admitImageInsertTarget(state, target, state.stateVersion);
      } else if (caret.selector.created_cell) {
        const { section, created_cell } = caret.selector;
        createdCellBox(state, section, created_cell);
        target = await editor.getCreatedCellTextTarget(
          { section, ...created_cell },
          { startUnit: caret.unit, endUnit: caret.unit },
          { token: state.token },
        );
        if (
          target.format !== 'hwp5' ||
          target.startUnit !== caret.unit ||
          target.endUnit !== caret.unit ||
          target.text !== caret.expected_text
        )
          throw Error('StaleImageInsert');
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
      const cellBox =
        target.coordinateSpace === 'created-cell-utf16'
          ? createdCellBox(state, caret.selector.section, caret.selector.created_cell!)
          : (imageCellBox(state, target, caret.cellLine) ?? textBox(state));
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
      checkImageCellSize(size, capture.cellBox);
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
