import type { HeadlessEditor } from '@ohah/hwpjs';

declare const editor: HeadlessEditor;
declare const section: number, pictureNode: number;

// 여기부터 문서에 보입니다.
import { RESIZE_PICTURE_ANCHORED_COMMAND } from '@ohah/hwpjs';

const read = await editor.getAnchoredPictureResize({ section, pictureNode });
if (read.state === 'available') {
  await editor.dispatchCommand(RESIZE_PICTURE_ANCHORED_COMMAND, {
    target: read.target,
    width: 6000,
    height: 3000,
    anchor: 'bottom_right',
  });
}
