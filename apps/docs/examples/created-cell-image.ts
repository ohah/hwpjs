import { INSERT_IMAGE_COMMAND, type HeadlessEditor } from '@ohah/hwpjs';

declare const editor: HeadlessEditor;
declare const table: { section: number; identity: string };
declare const imageBytes: Uint8Array;

// 여기부터 문서에 보입니다.
const state = editor.getEditorState();
const cell = { identity: table.identity, row: 0, column: 0 };
const target =
  (state.content as { format: string }).format === 'hwp5'
    ? await editor.getCreatedCellTextTarget(
        { section: table.section, ...cell },
        { startUnit: 0, endUnit: 0 },
      )
    : await editor.getInlineObjectInsertTarget({ section: table.section, created_cell: cell }, 0);
await editor.dispatchCommand(INSERT_IMAGE_COMMAND, {
  target,
  selectionVersion: state.stateVersion,
  options: { imageBytes, width: 2400, height: 1200 },
});
