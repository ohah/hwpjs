import type { HeadlessEditor, OriginalCellSelectionTarget } from '@ohah/hwpjs';

declare const editor: HeadlessEditor;
declare const selection: OriginalCellSelectionTarget;

// 여기부터 문서에 보입니다.
import { SET_ORIGINAL_CELL_INSETS_COMMAND } from '@ohah/hwpjs';

const read = await editor.getOriginalCellInsets(selection);
if (read.state === 'available') {
  await editor.dispatchCommand(SET_ORIGINAL_CELL_INSETS_COMMAND, {
    target: read.target,
    patch: { mode: 'custom', left: 720 },
  });
}
