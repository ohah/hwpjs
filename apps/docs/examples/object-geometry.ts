import {
  SET_OBJECT_GEOMETRY_COMMAND,
  type HeadlessEditor,
  type ObjectGeometrySelector,
} from '@ohah/hwpjs';

export async function resizeObject(editor: HeadlessEditor, selector: ObjectGeometrySelector) {
  const read = await editor.getObjectGeometry(selector);
  if (read.state !== 'available') return read;
  return editor.dispatchCommand(SET_OBJECT_GEOMETRY_COMMAND, {
    target: read.target,
    patch: {
      ...(read.observation.editable.size ? { width: 20000, height: 12000 } : {}),
      ...(read.observation.editable.position
        ? { horizontalOffset: -500, verticalOffset: 300 }
        : {}),
    },
  });
}
