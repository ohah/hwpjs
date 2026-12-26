import {
  SET_OBJECT_OUTER_MARGINS_COMMAND,
  type HeadlessEditor,
  type ObjectOuterMarginsSelector,
} from '@ohah/hwpjs';

export async function editTextBoxMargins(
  editor: HeadlessEditor,
  selector: ObjectOuterMarginsSelector,
) {
  const read = await editor.getObjectOuterMargins(selector);
  if (read.state !== 'available') return read;
  const { margins, verticalOnly } = read.observation;
  const patch = verticalOnly ? { top: 720, bottom: 2160 } : { left: 720, right: 2160 };
  return editor.dispatchCommand(SET_OBJECT_OUTER_MARGINS_COMMAND, {
    target: read.target,
    margins: { ...margins, ...patch },
  });
}
