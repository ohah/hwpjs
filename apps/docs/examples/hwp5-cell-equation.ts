import { INSERT_EQUATION_COMMAND, type HeadlessEditor } from '@ohah/hwpjs';

export async function insertHwp5CellEquation(editor: HeadlessEditor, identity: string) {
  const { stateVersion } = editor.getEditorState();
  const target = await editor.getCreatedCellTextTarget(
    { section: 0, identity, row: 0, column: 0 },
    { startUnit: 0, endUnit: 0 },
  );
  return editor.dispatchCommand(INSERT_EQUATION_COMMAND, {
    target,
    selectionVersion: stateVersion,
    options: {
      script: 'x over y',
      width: 6000,
      height: 2000,
      baseLine: 85,
      baseUnit: 1000,
      version: 'Equation Version 60',
      font: 'HYhwpEQ',
      lineMode: false,
    },
  });
}
